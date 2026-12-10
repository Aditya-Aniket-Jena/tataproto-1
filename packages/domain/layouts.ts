import type {Curve,Design,Point,Rack,RackMetrics,Vec3} from '../contracts'

// Annular sector, sampled to 24 segments per edge. Length follows the centreline.
// Centre the envelope so dimensions, camera bounds and saved coordinates agree.
export function curvedFootprint(curve:Curve):Point[] {
  const {lengthM,widthM,bendDeg}=curve
  const angle=bendDeg*Math.PI/180, radius=lengthM/angle
  if(![lengthM,widthM,bendDeg].every(Number.isFinite)||lengthM<=0||widthM<=0||bendDeg<10||bendDeg>150||radius<=widthM/2)throw Error('Use a 10–150° bend and a centreline radius greater than half the pack width.')
  const edge=(r:number)=>Array.from({length:25},(_,i):Point=>{
    const a=angle*(i/24-.5);return [r*Math.sin(a),r*Math.cos(a)]
  })
  const points=[...edge(radius+widthM/2),...edge(radius-widthM/2).reverse()]
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1])
  const cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2
  return points.map(([x,z])=>[x-cx,z-cz])
}
export function enclosureFootprint(enc:Design['enclosure']):Point[] {
  if(enc.shape==='curved'){
    if(!enc.curve)throw Error('Curved enclosure requires curve dimensions.')
    return curvedFootprint(enc.curve)
  }
  if(enc.shape==='polygon')return enc.polygon
  const [w,,d]=enc.sizeM,x=w/2,z=d/2
  return enc.shape==='l'?[[-x,-z],[x,-z],[x,0],[0,0],[0,z],[-x,z]]:[[-x,-z],[x,-z],[x,z],[-x,z]]
}
export const defaultRack:Rack={kind:'rack',racks:2,levels:4,modulesPerLevel:1,seriesModules:1,shelfGapM:.06,moduleGapM:.03,aisleM:.6}
export type ModuleSlot={id:string;rack:number;level:number;slot:number;positionM:Vec3}
export function rackLayout(d:Design):{modules:ModuleSlot[];sizeM:Vec3} {
  const r=d.rack
  if(!r)return {modules:[],sizeM:d.enclosure.sizeM}
  const [w,h,depth]=d.enclosure.sizeM,frame=.04
  const rackW=r.modulesPerLevel*w+(r.modulesPerLevel-1)*r.moduleGapM+2*frame
  const rackH=r.levels*(h+r.shelfGapM)+frame
  const width=r.racks*rackW+(r.racks-1)*r.aisleM
  const modules:ModuleSlot[]=[]
  for(let rack=0;rack<r.racks;rack++)for(let level=0;level<r.levels;level++)for(let slot=0;slot<r.modulesPerLevel;slot++){
    modules.push({id:`R${rack+1}-L${level+1}-M${slot+1}`,rack,level,slot,positionM:[-width/2+rack*(rackW+r.aisleM)+frame+w/2+slot*(w+r.moduleGapM),frame+r.shelfGapM+level*(h+r.shelfGapM)+h/2,0]})
  }
  return {modules,sizeM:[width,rackH,depth+2*frame]}
}
export function rackMetrics(d:Design,massKg=0,cost=0):RackMetrics|null {
  if(!d.rack)return null
  const {modules,sizeM}=rackLayout(d),n=modules.length,s=d.rack.seriesModules,p=n/s
  const v=d.series*d.cell.nominalV,ah=d.parallel*d.cell.capacityAh,wh=n*v*ah
  return {moduleCount:n,seriesModules:s,parallelStrings:p,nominalV:s*v,capacityAh:p*ah,nominalWh:wh,usableWh:.9*wh,moduleMassKg:n*massKg,moduleCost:n*cost,sizeM}
}
