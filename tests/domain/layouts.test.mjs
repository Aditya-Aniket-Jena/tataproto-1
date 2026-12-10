import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const temp=await mkdtemp(path.join(tmpdir(),'volttwin-layouts-')),out=path.join(temp,'layouts.mjs')
const {outputFiles}=await build({stdin:{contents:`export {rebuild,setProfile} from './packages/domain/editor';export * from './packages/domain/layouts';export {planSVG,rackSVG} from './apps/web/src/results/report';export {createRackScene} from './apps/web/src/viewport/rack-scene';export * as T from 'three'`,resolveDir:root},bundle:true,write:false,outfile:out,format:'esm',platform:'node',logLevel:'silent'})
await writeFile(out,outputFiles[0].contents)
const {rebuild,setProfile,curvedFootprint,enclosureFootprint,rackLayout,rackMetrics,defaultRack,planSVG,rackSVG,createRackScene,T}=await import(pathToFileURL(out).href)
after(()=>rm(temp,{recursive:true,force:true}))
const baseline=JSON.parse(await readFile(path.join(root,'data/presets/baseline.json'),'utf8'))
const catalogue=JSON.parse(await readFile(path.join(root,'data/presets/catalogue.json'),'utf8'))
const curved=(bendDeg=70)=>rebuild({...structuredClone(baseline),layout:{...baseline.layout,kind:'staggered'},enclosure:{...baseline.enclosure,shape:'curved',curve:{lengthM:.65,widthM:.21,bendDeg}}})
function backend(design){
  const result=spawnSync(path.join(root,'.venv/bin/python'),['-c',`import json,sys
from packages.domain import preflight
from packages.domain.geometry import footprint
from services.simulation.thermal import _case_geometry
from services.simulation import run_network
d=json.load(sys.stdin)
p=preflight(d)
out=dict(preflight=p,footprint=footprint(d['enclosure']),caseGeometry=_case_geometry(d['enclosure']))
if p['valid']:
 d['scenario'].update(steps=[dict(kind='discharge',durationS=20,rateC=.2)],sampleS=5,initialSoc=.7,repeats=1)
 r=run_network(d)
 out['run']=dict(status=r['status'],cellIds=r['cellIds'],frames=r['frames'])
print(json.dumps(out))`],{cwd:root,input:JSON.stringify(design),encoding:'utf8'})
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout)
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)
test('curved packing agrees across frontend, backend, thermal shell and recorded cell IDs',()=>{
  for(const angle of [10,70,150]){
    const d=curved(angle),original=JSON.stringify(d),r=backend(d)
    assert.ok(r.preflight.valid,JSON.stringify(r.preflight.errors))
    assert.equal(d.cells.length,117);assert.equal(new Set(d.cells.map(c=>c.id)).size,117)
    assert.deepEqual(d.cells.map(c=>c.id),baseline.cells.map(c=>c.id))
    assert.deepEqual(d.sensors,baseline.sensors)
    const poly=enclosureFootprint(d.enclosure)
    assert.equal(poly.length,50)
    poly.forEach((pt,i)=>pt.forEach((v,k)=>close(v,r.footprint[i][k])))
    const area=Math.abs(poly.reduce((sum,[x,z],i)=>{const b=poly[(i+1)%poly.length];return sum+x*b[1]-b[0]*z},0))/2
    close(r.caseGeometry[0],area)
    const shell=r.preflight.metrics.bom.find(o=>o.name==='Aluminium enclosure').massKg
    close(shell,r.caseGeometry[1]*d.enclosure.wallM*2700)
    assert.match(planSVG(d),/<polygon/)
    assert.ok(planSVG(d).includes(String(poly[3][0])))
    assert.equal(r.run.status,'succeeded');assert.equal(r.run.cellIds.length,117)
    assert.ok(r.run.frames.at(-1).deliveredWh>0)
    assert.equal(JSON.stringify(d),original)
  }
})
test('curved templates place prismatic/pouch cells and preserve an assembly on insufficient space',()=>{
  for(const cell of catalogue.filter(c=>c.shape!=='cylindrical')){
    const d=rebuild({...curved(),cell,series:3,parallel:2,layout:{kind:'grid',gapM:.002,layers:2}})
    assert.equal(d.cells.length,6);assert.ok(backend(d).preflight.valid)
  }
  const d=curved(),saved=JSON.stringify(d)
  assert.throws(()=>rebuild({...d,enclosure:{...d.enclosure,curve:{lengthM:.03,widthM:.01,bendDeg:70}}}),/fits .* of 117/)
  assert.equal(JSON.stringify(d),saved)
  assert.throws(()=>curvedFootprint({lengthM:.03,widthM:.2,bendDeg:150}),/radius/)
})
test('rack geometry has non-overlapping bounded modules, stable positions and matching system totals',()=>{
  for(const kind of ['stack','rack']){
    const d={...setProfile(baseline,'solar'),rack:{...defaultRack,kind,racks:2,levels:3,modulesPerLevel:2,seriesModules:3}}
    const saved=JSON.stringify(d),layout=rackLayout(d),r=backend(d),m=rackMetrics(d,r.preflight.metrics.massKg,r.preflight.metrics.cost)
    assert.ok(r.preflight.valid,JSON.stringify(r.preflight.errors))
    assert.equal(layout.modules.length,12);assert.equal(new Set(layout.modules.map(o=>o.id)).size,12)
    for(const [key,value] of Object.entries(m)){
      if(Array.isArray(value))value.forEach((v,i)=>close(v,r.preflight.metrics.rack[key][i]))
      else close(value,r.preflight.metrics.rack[key])
    }
    assert.equal(m.seriesModules,3);assert.equal(m.parallelStrings,4)
    close(m.nominalWh,m.nominalV*m.capacityAh)
    const [w,h,depth]=d.enclosure.sizeM
    for(const a of layout.modules){
      assert.ok(Math.abs(a.positionM[0])+w/2<=layout.sizeM[0]/2+1e-9)
      assert.ok(a.positionM[1]-h/2>=0&&a.positionM[1]+h/2<=layout.sizeM[1]+1e-9)
      for(const b of layout.modules)if(a!==b)assert.ok(Math.abs(a.positionM[0]-b.positionM[0])>=w-1e-9||Math.abs(a.positionM[1]-b.positionM[1])>=h-1e-9||Math.abs(a.positionM[2]-b.positionM[2])>=depth-1e-9)
    }
    const model=createRackScene(d);assert.equal(model.body.count,12);model.root.updateMatrixWorld(true)
    for(const [i,slot] of layout.modules.entries()){
      const matrix=new T.Matrix4();model.body.getMatrixAt(i,matrix)
      new T.Vector3().setFromMatrixPosition(matrix).toArray().forEach((v,k)=>assert.ok(Math.abs(v-slot.positionM[k])<1e-6))
    }
    assert.equal((rackSVG(d).match(/<rect/g)||[]).length,12)
    assert.equal(r.preflight.thermalNodes,118);assert.equal(r.run.cellIds.length,117)
    assert.ok(r.preflight.warnings.some(w=>/representative module/.test(w)))
    assert.equal(setProfile(d,'vehicle').rack,undefined)
    assert.equal(JSON.stringify(d),saved)
    model.root.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose()})
  }
})
