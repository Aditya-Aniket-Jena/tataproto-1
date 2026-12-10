import * as T from 'three'
import type {Design} from '@contracts'
import {rackLayout} from '@domain/layouts'

export function createRackScene(d:Design){
  const r=d.rack!,layout=rackLayout(d),root=new T.Group(),[w,h,depth]=d.enclosure.sizeM
  const body=new T.InstancedMesh(new T.BoxGeometry(w,h,depth),new T.MeshStandardMaterial({color:'#618c86',metalness:.35,roughness:.52}),layout.modules.length)
  const front=new T.InstancedMesh(new T.BoxGeometry(w*.92,h*.8,.002),new T.MeshStandardMaterial({color:'#d7e3df',metalness:.25,roughness:.6}),layout.modules.length)
  const handles=new T.InstancedMesh(new T.BoxGeometry(w*.3,Math.min(.012,h*.15),.008),new T.MeshStandardMaterial({color:'#314b52'}),layout.modules.length)
  for(const [i,module] of layout.modules.entries()){
    const [x,y,z]=module.positionM
    body.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z));body.setColorAt(i,new T.Color('#d4e5df'))
    front.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z+depth/2+.001))
    handles.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z+depth/2+.006))
  }
  root.add(body,front,handles)
  const frame=new T.MeshStandardMaterial({color:r.kind==='rack'?'#62737e':'#8b9c9d',metalness:.6,roughness:.5})
  const rackW=r.modulesPerLevel*w+(r.modulesPerLevel-1)*r.moduleGapM+.08
  const box=(size:number[],at:number[])=>{const m=new T.Mesh(new T.BoxGeometry(...size as [number,number,number]),frame);m.position.set(...at as [number,number,number]);root.add(m)}
  for(let rack=0;rack<r.racks;rack++){
    const centre=-layout.sizeM[0]/2+rack*(rackW+r.aisleM)+rackW/2
    for(const x of [-1,1])for(const z of [-1,1])box([.018,layout.sizeM[1],.018],[centre+x*(rackW/2-.009),layout.sizeM[1]/2,z*(depth/2+.03)])
    for(let level=0;level<r.levels;level++){
      const y=.04+r.shelfGapM+level*(h+r.shelfGapM)-.006
      box([rackW,.012,depth+.06],[centre,y,0])
    }
  }
  return {root,body,front,handles,...layout}
}
