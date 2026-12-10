import type { Cell, Design, Point, Scenario, Vec3 } from '../contracts'
import { enclosureFootprint } from './layouts'

const CLEARANCE = 0.003
const EPS = 1e-9
const MAX_CELLS = 512

function pointInside([x, z]: Point, polygon: Point[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[i], [bx, bz] = polygon[j]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

function distance(point: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / length2))
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz)
}

function fits(shape: Design['cell']['shape'], x: number, z: number, w: number, d: number, wall: number, poly: Point[]) {
  if (!pointInside([x, z], poly)) return false
  if (shape === 'cylindrical') {
    return poly.every((a, i) => distance([x, z], a, poly[(i + 1) % poly.length]) >= w / 2 + wall - EPS)
  }
  // Minkowski expansion by the wall gives a conservative rectangle for cornered cells.
  const dx = w / 2 + wall - EPS, dz = d / 2 + wall - EPS
  const corners: Point[] = [[x-dx,z-dz], [x+dx,z-dz], [x+dx,z+dz], [x-dx,z+dz]]
  if (!corners.every(p => pointInside(p, poly))) return false
  // Clip each polygon edge against the rectangle. This catches narrow re-entrant notches.
  return !poly.some((a, i) => {
    const b = poly[(i + 1) % poly.length]
    let t0 = 0, t1 = 1
    for (const [axis, centre, half] of [[0,x,dx], [1,z,dz]]) {
      const change = b[axis] - a[axis]
      if (Math.abs(change) < EPS) {
        if (Math.abs(a[axis] - centre) >= half) return false
      } else {
        const first = (centre - half - a[axis]) / change
        const last = (centre + half - a[axis]) / change
        t0 = Math.max(t0, Math.min(first, last))
        t1 = Math.min(t1, Math.max(first, last))
      }
    }
    return t0 < t1 - EPS
  })
}

type Lattice = { positions: Vec3[]; sizeM: Vec3 }
function generate(d: Design): Lattice {
  const [w,h,depth] = d.cell.sizeM, wall = d.enclosure.wallM, gap = d.layout.gapM
  const stacked = d.layout.kind === 'stacked'
  const columnCount = stacked ? d.parallel : d.series
  const chainLength = stacked ? d.series : d.parallel
  const layers = Math.min(d.layout.layers, chainLength)
  const target = d.series * d.parallel
  const rows = Math.ceil(chainLength / layers)
  const hex = d.layout.kind === 'staggered' && d.cell.shape === 'cylindrical'
  const px = w + gap, pz = (depth + gap) * (hex ? Math.sqrt(3)/2 : 1)
  const margin = wall + CLEARANCE
  const height = layers * h + (layers-1)*gap + 2*margin
  const precision = (n:number) => Math.round(n * 1e9) / 1e9
  const y = (layer:number) => precision(margin + h/2 + layer*(h+gap))
  if (!Number.isInteger(target) || target < 1 || target > MAX_CELLS || layers < 1 || Math.min(px,pz,h) <= 0) {
    return { positions: [], sizeM: d.enclosure.sizeM }
  }
  if (d.enclosure.shape === 'polygon' || d.enclosure.shape === 'curved') {
    const poly = enclosureFootprint(d.enclosure)
    if (poly.length < 3) return { positions: [], sizeM: d.enclosure.sizeM }
    const xs = poly.map(p=>p[0]), zs = poly.map(p=>p[1])
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
    const sizeM: Vec3 = [maxX-minX, height, maxZ-minZ]
    const positions: Vec3[] = []
    let candidates = 0
    const firstX = minX+wall+w/2+1e-7, firstZ = minZ+wall+depth/2+1e-7
    for (let layer=0;layer<layers;layer++) {
      for (let col=0; firstX+col*px <= maxX-wall-w/2+EPS;col++) {
        for (let row=0; firstZ+row*pz <= maxZ-wall-depth/2+EPS;row++) {
          const x = firstX+(col+(hex && row%2 ? .5 : 0))*px, z = firstZ+row*pz
          if (++candidates>50000) return { positions,sizeM }
          if (fits(d.cell.shape,x,z,w,depth,wall,poly)) positions.push([precision(x),y(layer),precision(z)])
          if (positions.length === target) return { positions,sizeM }
        }
      }
    }
    return { positions,sizeM }
  }
  // The rectangular generator keeps an electrical group in a physical column where possible.
  const stagger = hex && rows>1 ? px/2 : 0
  const size = (cols:number, r:number):Vec3 => [
    precision(w+(cols-1)*px+stagger+2*margin),precision(height),precision(depth+(r-1)*pz+2*margin),
  ]
  const slots = (col:number,row:number,layer:number,cols:number,r:number):Vec3 => [
    precision((col-(cols-1)/2)*px+(hex && row%2 ? px/2 : 0)-stagger/2),
    y(layer), precision((row-(r-1)/2)*pz),
  ]
  if (d.enclosure.shape === 'rectangle') {
    const positions = Array.from({length:target},(_,i) => {
      const group=Math.floor(i/d.parallel), branch=i%d.parallel
      const index=stacked ? group : branch
      return slots(stacked ? branch : group,index%rows,Math.floor(index/rows),columnCount,rows)
    })
    return { positions,sizeM:size(columnCount,rows) }
  }
  // Add slots along X until the missing upper-right quadrant and its wall clearances can be honoured.
  const r = Math.max(2,rows)
  for (let cols = Math.max(2,columnCount); cols <= 2*target+8; cols++) {
    const sizeM=size(cols,r), x=sizeM[0]/2, z=sizeM[2]/2
    const poly:Point[]=[[-x,-z],[x,-z],[x,0],[0,0],[0,z],[-x,z]]
    const positions:Vec3[]=[]
    for (let col=0;col<cols;col++) for (let layer=0;layer<layers;layer++) for(let row=0;row<r;row++) {
      const p=slots(col,row,layer,cols,r)
      if (fits(d.cell.shape,p[0],p[2],w,depth,wall,poly)) positions.push(p)
      if (positions.length === target) return { positions,sizeM }
    }
  }
  return { positions: [],sizeM: d.enclosure.sizeM }
}

/** Explicitly repack the module. Position/orientation reset; surviving IDs and their probes are retained. */
export function rebuild(d: Design): Design {
  const { positions,sizeM } = generate(d)
  if(positions.length!==d.series*d.parallel)throw Error(`Enclosure fits ${positions.length} of ${d.series*d.parallel} cells. Enlarge the footprint, add layers, or reduce series/parallel counts. The existing assembly was preserved.`)
  const existing = new Map(d.cells.map(c => [c.id,c]))
  const groups = new Map<number, Cell[]>()
  for (const c of existing.values()) {
    const group=groups.get(c.group) ?? []
    group.push(c)
    groups.set(c.group,group)
  }
  const retained = positions.map((_,i) => groups.get(Math.floor(i/d.parallel))?.[i%d.parallel])
  const reserved = new Set(retained.flatMap(c => c ? [c.id] : []))
  const surplus = [...existing.values()].filter(c => !reserved.has(c.id))
  let serial = d.cells.reduce((max,c)=>Math.max(max,Number(/^C(\d+)$/.exec(c.id)?.[1] ?? 0)),0)
  const cells:Cell[] = positions.map((positionM,i) => {
    const old=retained[i] ?? surplus.shift()
    return { id:old?.id ?? 'C'+String(++serial).padStart(3,'0'), group:Math.floor(i/d.parallel),positionM,
      rotationDeg:[0,0,0],polarity:old?.polarity ?? 1 }
  })
  const ids = new Set(cells.map(c=>c.id))
  return {...d,enclosure:{...d.enclosure,sizeM,polygon:d.enclosure.shape==='polygon'?d.enclosure.polygon:[]},cells,sensors:d.sensors.filter(s=>ids.has(s.cellId))}
}

export function setProfile(d:Design,profile:Design['profile']):Design {
  if (d.profile===profile) return d
  const {rack,...module}=d
  return {...module,...(profile==='solar'&&rack?{rack}:{}),profile,limits:{massKg:profile==='vehicle'?15:null,peakC:55,nominalV:[45,51],minUsableWh:1800,
    maxChargeMin:profile==='vehicle'?90:240}}
}

export const scenarioNames = ['Proposal · hot charge','Laboratory ambient','Hot ambient','Cold charge','Ambient ramp','Charging heat load','Repeated discharge pulses','Fan failure','Seeded cell variation']

export function scenarioPreset(name:string,d:Design):Scenario {
  const base:Scenario = {name,ambientC:25,initialC:25,initialSoc:.1,targetSoc:1,seed:42,variationPct:0,
    ambientRampC:0,solarW:0,fanFailureS:null,sampleS:30,maxStepS:2,repeats:1,
    steps:[{kind:'charge',durationS:7200,rateC:1},{kind:'cv',durationS:7200,cutoffC:.05}]}
  switch(name) {
    case 'Proposal · hot charge': return {...base,ambientC:35,initialC:35}
    case 'Hot ambient': return {...base,ambientC:40,initialC:40}
    case 'Cold charge': return {...base,ambientC:-5,initialC:-5}
    case 'Ambient ramp': return {...base,initialSoc:.85,ambientC:20,initialC:20,ambientRampC:20,
      steps:[{kind:'discharge',durationS:2000,rateC:.75}]}
    case 'Charging heat load': return {...base,ambientC:35,initialC:35,solarW:14}
    case 'Repeated discharge pulses': return {...base,initialSoc:.85,steps:[
      {kind:'pulse',durationS:300,rateC:1.2,periodS:30,duty:.5},{kind:'rest',durationS:60}],repeats:3,sampleS:5}
    case 'Fan failure': return {...base,ambientC:35,initialC:35,fanFailureS:600}
    case 'Seeded cell variation': return {...base,initialSoc:.8,variationPct:4,
      steps:[{kind:'discharge',rateC:.75,durationS:2000}]}
    case 'Laboratory ambient': return base
    default: return {...d.scenario}
  }
}
