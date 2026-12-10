import * as T from 'three'
import type {Design,Frame,Point,ViewField} from '@contracts'
import type {AssemblyOptions} from './assembly'
import {cellMatrix,footprint} from './geometry'
import {fieldColor,fieldValues,fieldScale,matchCellIds} from './fields'

type Face={points:T.Vector3[];color:string;depth:number;edge?:string}
const p=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
// A software vector projection uses the same camera, engineering coordinates and hit-testing
// when the browser refuses WebGL. It is deliberately labelled in the viewport controls.
export class CanvasProjection{
  private ctx:CanvasRenderingContext2D
  private w=0
  private h=0
  constructor(private canvas:HTMLCanvasElement){
    const ctx=canvas.getContext('2d')
    if(!ctx)throw new Error('This browser could not allocate a 3D or 2D drawing context.')
    this.ctx=ctx
  }
  resize(w:number,h:number){this.w=w;this.h=h;const d=Math.min(1.5,devicePixelRatio||1);this.canvas.width=Math.round(w*d);this.canvas.height=Math.round(h*d);this.ctx.setTransform(d,0,0,d,0,0)}
  draw(design:Design,camera:T.Camera,opts:AssemblyOptions,selected:string[],field:ViewField,frame:Frame|null,ids:string[],range:Point|undefined,clip:number|null,ruler:T.Vector3[]){
    const ctx=this.ctx,w=this.w,h=this.h
    const xy=(s:T.Vector3)=>{const a=s.clone().project(camera);return[(a.x+1)*w/2,(1-a.y)*h/2]}
    const path=(pts:T.Vector3[])=>{ctx.beginPath();for(const [i,point] of pts.entries()){const [x,y]=xy(point);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}}
    const line=(a:T.Vector3,b:T.Vector3,color:string,width=1)=>{ctx.lineWidth=width;ctx.strokeStyle=color;path([a,b]);ctx.stroke()}
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#edf1f3';ctx.fillRect(0,0,w,h)
    const [W,H,D]=design.enclosure.sizeM,s=Math.max(W,D,.03),grid=s<.09?.005:s>.55?.025:.01,extent=grid*40
    for(let i=-40;i<=40;i++){
      const co=i%5===0?'#d6dfe2':'#e0e6e8'
      line(p(i*grid,-.0007,-extent),p(i*grid,-.0007,extent),co,.7)
      line(p(-extent,-.0007,i*grid),p(extent,-.0007,i*grid),co,.7)
    }
    const faces:Face[]=[]
    const add=(points:T.Vector3[],color:string,edge?:string)=>{
      if(clip!==null && points.every(pt=>pt.y>clip*H))return
      let sum=0;for(const pt of points)sum+=pt.clone().applyMatrix4(camera.matrixWorldInverse).z
      faces.push({points,color,edge,depth:sum/points.length})
    }
    const footprintPoints=footprint(design)
    const [cx,cy]=xy(p(0,0,0));const shadow=ctx.createRadialGradient(cx,cy,2,cx,cy,Math.max(24,w*.31))
    shadow.addColorStop(0,'rgba(65,91,90,.19)');shadow.addColorStop(1,'rgba(65,91,90,0)');ctx.fillStyle=shadow;ctx.fillRect(0,0,w,h)
    if(opts.shell!=='hidden'&&!opts.hidden.has('enclosure')&&(!opts.isolated||opts.isolated.has('enclosure'))){
      const baseY=design.enclosure.wallM,height=opts.shell==='cutaway'?H*.235:H, clear=opts.shell==='clear'
      add(footprintPoints.map(q=>p(q[0],baseY,q[1])),clear?'rgba(84,102,106,.15)':'#68777b')
      footprintPoints.forEach((a,i)=>{const b=footprintPoints[(i+1)%footprintPoints.length];add([p(a[0],0,a[1]),p(b[0],0,b[1]),p(b[0],height,b[1]),p(a[0],height,a[1])],clear?'rgba(104,125,133,.18)':'#56656c',selected.includes('enclosure')?'#078b80':'#809195')})
    }
    const values=matchCellIds(design,ids)?fieldValues(field,frame):undefined,scale=fieldScale(values,field==='temperature'?range:undefined),lookup=new Map(ids.map((id,i)=>[id,i]))
    const [cw,ch,cd]=design.cell.sizeM,segments=18
    const sensorCells=new Set(design.sensors.map(o=>o.cellId))
    const collectors=new Map<number,{id:string;top:T.Vector3;base:T.Vector3}[]>()
    const showComponent=(id:string)=>!opts.hidden.has(id)&&(!opts.isolated||opts.isolated.has(id))
    const drawStrip=(a:T.Vector3,b:T.Vector3,width:number,colour:string)=>{
      const z=b.clone().sub(a).normalize(),normal=new T.Vector3().crossVectors(p(0,1,0),z)
      if(normal.lengthSq()<1e-8)normal.set(1,0,0)
      normal.normalize().multiplyScalar(width*.5)
      add([a.clone().add(normal),a.clone().sub(normal),b.clone().sub(normal),b.clone().add(normal)],colour)
    }
    for(const cell of design.cells){
      if(opts.hidden.has(cell.id)||opts.isolated&&!opts.isolated.has(cell.id))continue
      const m=cellMatrix(cell,opts.exploded,H)
      if(cell.polarity===-1)m.multiply(new T.Matrix4().makeRotationX(Math.PI))
      const pt=(x:number,y:number,z:number)=>p(x,y,z).applyMatrix4(m)
      const isCylinder=design.cell.shape==='cylindrical'
      const group=collectors.get(cell.group)||[], rise=opts.exploded*.14*H
      const top=pt(isCylinder?0:cw*.28,ch*.501+rise,0),base=isCylinder?pt(0,-ch*.499-rise,0):pt(-cw*.28,ch*.501+rise,0)
      group.push({id:cell.id,top,base});collectors.set(cell.group,group)
      const col=fieldColor(new T.Color(),cell,design,values&&lookup.has(cell.id)||['material','geometry','topology'].includes(field)?field:'geometry',values?.[lookup.get(cell.id)??-1],scale)
      const ring=(r:number,y:number)=>Array.from({length:segments},(_,i)=>{const a=i*2*Math.PI/segments;return pt(Math.cos(a)*cw*r,y,Math.sin(a)*cd*r)})
      const corners=(r:number,y:number)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>pt(x*r*cw,y,z*r*cd))
      const cross=design.cell.shape==='cylindrical'?ring:corners
      const upper=cross(.496,ch*.484), lower=cross(.495,-ch*.49)
      upper.forEach((a,i)=>{
        const j=(i+1)%upper.length,theta=i*2*Math.PI/upper.length
        const side=new T.Color('#'+col.getHexString()).multiplyScalar(.63+.30*(Math.cos(theta+.65)+1))
        add([lower[i],lower[j],upper[j],a],'#'+side.getHexString(),opts.wire?'#879b9c':undefined)
      })
      const capY=ch*.495, edge=selected.includes(cell.id)?'#00bca4':undefined
      add(upper,'#'+col.clone().lerp(new T.Color('#a7b7b6'),.18).getHexString(),edge)
      if(design.cell.shape==='cylindrical'){
        add(ring(.396,capY),'#bdcbcc',edge);add(ring(.288,capY+.00012),'#617272')
        add(ring(.213,capY+.00030),'#e0e5e4')
      }else{
        add(corners(.46,capY),'#b5c1c4')
        for(const sign of [-1,1])add([[.20,-.11],[.34,-.11],[.34,.11],[.20,.11]].map(([x,z])=>pt(sign*x*cw,ch*.51,z*cd)),sign<0?'#8c9ba1':'#b88d70')
      }
      if((values&&lookup.has(cell.id))||field==='topology')add(cross(.414,capY+.0005),'#'+col.getHexString(),edge)
      if(sensorCells.has(cell.id))add([pt(cw*.21,ch*.505,-cd*.08),pt(cw*.35,ch*.505,-cd*.08),pt(cw*.35,ch*.505,cd*.08),pt(cw*.21,ch*.505,cd*.08)],'#496d9c')
    }
    if(showComponent('busbars') && (!values||opts.connections)){
      const series=[...collectors.entries()].sort((a,b)=>a[0]-b[0])
      for(const [,members] of series){
        const pool=members.slice().sort((a,b)=>a.id.localeCompare(b.id));let current=pool.shift()
        while(current&&pool.length){
          let nearest=0
          for(let j=1;j<pool.length;j++)if(current.top.distanceToSquared(pool[j].top)<current.top.distanceToSquared(pool[nearest].top))nearest=j
          const next=pool.splice(nearest,1)[0]
          drawStrip(current.top,next.top,cw*.135,opts.connections?'#bf9160':'#bab1a3')
          if(opts.connections)drawStrip(current.base,next.base,cw*.13,'#af8255')
          current=next
        }
      }
      if(opts.connections)for(let i=1;i<series.length;i++){
        if(series[i][0]!==series[i-1][0]+1)continue
        const a=series[i-1][1].reduce((v,u)=>v.top.z>u.top.z?v:u).top
        const b=series[i][1].reduce((v,u)=>v.base.z>u.base.z?v:u).base
        const z=Math.max(a.z,b.z)+cd*.58,aa=p(a.x,a.y,z),bb=p(b.x,b.y,z)
        drawStrip(a,aa,cw*.11,'#a47950');drawStrip(aa,bb,cw*.11,'#ad794a');drawStrip(bb,b,cw*.11,'#a47950')
      }
    }
    if(showComponent('cooling')&&design.cooling.mode==='air'){
      const ax=design.cooling.direction.endsWith('x'),sign=design.cooling.direction.startsWith('-')?1:-1
      const span=Math.min(H*.77,(ax?D:W)*.83),cent=ax?p(sign*(W/2+span*.07),H*.5,0):p(0,H*.5,sign*(D/2+span*.07))
      const fan=(u:number,v:number,n:number)=>ax?p(cent.x+sign*n,cent.y+v,cent.z+u):p(cent.x+u,cent.y+v,cent.z+sign*n)
      const rot=(a:number,r:number,n=0)=>fan(Math.cos(a)*r,Math.sin(a)*r,n)
      const count=30
      for(let i=0;i<count;i++){const a=i*2*Math.PI/count,b=(i+1)*2*Math.PI/count;add([rot(a,span*.47),rot(b,span*.47),rot(b,span*.36),rot(a,span*.36)],'#44575d')}
      for(let i=0;i<7;i++){const a=i*2*Math.PI/7;add([rot(a,span*.085),rot(a+.37,span*.34),rot(a+.77,span*.31),rot(a+.55,span*.11)],'#70858b')}
      add(Array.from({length:16},(_,i)=>rot(i*2*Math.PI/16,span*.108,span*.017)),'#4e6066')
    }else if(showComponent('cooling') && ['liquid','plate','fixed'].includes(design.cooling.mode)){
      add(footprintPoints.map(([x,z])=>p(x*.98,design.enclosure.wallM*1.76+opts.exploded*H*.17,z*.98)),'#a9b9bd')
    }
    faces.sort((a,b)=>a.depth-b.depth)
    for(const f of faces){path(f.points);ctx.closePath();ctx.fillStyle=f.color;ctx.fill();if(f.edge){ctx.strokeStyle=f.edge;ctx.lineWidth=f.edge==='#00bca4'?2.4:.8;ctx.stroke()}}
    if(ruler.length===2)line(ruler[0],ruler[1],'#008578',2)
    for(const q of ruler){const [x,y]=xy(q);ctx.fillStyle='#008578';ctx.beginPath();ctx.arc(x,y,3,0,2*Math.PI);ctx.fill()}
  }
}
