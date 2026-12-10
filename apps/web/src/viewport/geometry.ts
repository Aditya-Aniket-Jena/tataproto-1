import * as T from 'three'
import type {Cell, Design, Point, Vec3} from '@contracts'
import {enclosureFootprint} from '@domain/layouts'

// All geometry and picking stay in engineering metres. Euler rotations follow XYZ order.
export function cellMatrix(cell:Cell, exploded:number, enclosureHeight:number):T.Matrix4 {
  const p = new T.Vector3(...cell.positionM)
  p.set(p.x*(1+exploded*.22),p.y+exploded*(enclosureHeight*.45+p.y*.32),p.z*(1+exploded*.22))
  const q = new T.Quaternion().setFromEuler(new T.Euler(...cell.rotationDeg.map(T.MathUtils.degToRad) as Vec3, 'XYZ'))
  return new T.Matrix4().compose(p, q, new T.Vector3(1,1,1))
}
export function boundsOf(design:Design, exploded=0):T.Box3 {
  const [w,h,d]=design.enclosure.sizeM
  const box = new T.Box3(new T.Vector3(-w/2,0,-d/2),new T.Vector3(w/2,h,d/2))
  const [cw,ch,cd]=design.cell.sizeM
  const cellBox=new T.Box3(new T.Vector3(-cw/2,-ch/2,-cd/2),new T.Vector3(cw/2,ch/2,cd/2))
  for (const cell of design.cells) box.union(cellBox.clone().applyMatrix4(cellMatrix(cell,exploded,h)))
  return box
}

export function footprint(design:Design):Point[] {
  return enclosureFootprint(design.enclosure)
}

export function orientedDimensions(cell:Cell, size:Vec3):T.Box3 {
  const [w,h,d]=size
  return new T.Box3(new T.Vector3(-w/2,-h/2,-d/2),new T.Vector3(w/2,h/2,d/2)).applyMatrix4(cellMatrix(cell,0,0))
}

export function minClearance(design:Design,ids:string[]):number|null {
  if (design.enclosure.shape !== 'rectangle' || !ids.length) return null
  const [w,h,d]=design.enclosure.sizeM, wall=design.enclosure.wallM
  const cells=design.cells.filter(c=>ids.includes(c.id))
  if (!cells.length) return null
  return Math.min(...cells.map(cell=>{
    const b=orientedDimensions(cell,design.cell.sizeM)
    return Math.min(b.min.x + w/2 - wall, w/2 - wall - b.max.x, b.min.y - wall, h-wall-b.max.y,b.min.z+d/2-wall,d/2-wall-b.max.z)
  }))
}

export function makeFloor(points:Point[], thick:number):T.ExtrudeGeometry {
  const path=new T.Shape()
  points.forEach(([x,z],i)=> i ? path.lineTo(x,-z) : path.moveTo(x,-z))
  path.closePath()
  const g=new T.ExtrudeGeometry(path,{depth:thick,bevelEnabled:false,curveSegments:1})
  g.rotateX(-Math.PI/2)
  return g
}

export function lineSegments(points:T.Vector3[], colour:string, opacity=1) {
  const mat=new T.LineBasicMaterial({color:colour,transparent:opacity<1,opacity,depthWrite:false})
  return new T.LineSegments(new T.BufferGeometry().setFromPoints(points),mat)
}

export function rod(a:T.Vector3,b:T.Vector3,width:number,height:number,material:T.Material) {
  const vector=b.clone().sub(a)
  const length=Math.max(1e-6,vector.length())
  const mesh=new T.Mesh(new T.BoxGeometry(width,height,length),material)
  mesh.position.copy(a).lerp(b,.5)
  // A horizontal busbar stays flat. Near-vertical outside risers use the same cross-section.
  const z=vector.normalize()
  const x=new T.Vector3().crossVectors(new T.Vector3(0,1,0),z)
  if (x.lengthSq()<1e-8) x.set(1,0,0)
  x.normalize()
  mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,new T.Vector3().crossVectors(z,x).normalize(),z))
  mesh.castShadow=true
  return mesh
}

export function selectionOutline(cell:Cell, size:Vec3, exploded:number, h:number):T.LineSegments {
  const [w,height,d]=size
  const geometry=new T.BoxGeometry(w*1.045,height*1.015,d*1.045)
  const edges=new T.EdgesGeometry(geometry)
  geometry.dispose()
  const object=new T.LineSegments(edges,new T.LineBasicMaterial({color:'#008777',depthTest:false,transparent:true,opacity:.94}))
  object.applyMatrix4(cellMatrix(cell,exploded,h))
  object.renderOrder=8
  return object
}

export function disposeTree(root:T.Object3D) {
  const geometry=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>()
  root.traverse(obj=>{
    const drawable=obj as T.Mesh
    if (drawable.geometry) geometry.add(drawable.geometry)
    if (drawable.material) {
      for (const mat of Array.isArray(drawable.material) ? drawable.material : [drawable.material]) {
        materials.add(mat)
        if ('map' in mat && mat.map instanceof T.Texture) textures.add(mat.map)
      }
    }
    if (obj instanceof T.InstancedMesh) obj.dispose()
  })
  for (const g of geometry) g.dispose()
  for (const m of materials) m.dispose()
  for (const t of textures) t.dispose()
}
