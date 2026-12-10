// Run with node --test apps/web/src/viewport/viewport.test.mjs after npm ci.
// Only the nameplate's optional canvas context is absent. All geometry, intersections,
// matrices and per-instance colour buffers use the production Three.js implementation.
import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'

const dir=dirname(fileURLToPath(import.meta.url))
const root=join(dir,'../../../..')
const temp=await mkdtemp(join(tmpdir(),'volttwin-geometry-'))
const dest=join(temp,'test.mjs')
const {outputFiles}=await build({stdin:{
  contents:`export * as T from 'three';export {Assembly} from './assembly';
    export {boundsOf,cellMatrix,footprint,minClearance,orientedDimensions} from './geometry';
    export {fieldColor,fieldScale,matchCellIds} from './fields';export {transformedDesign} from './engine';`,
  resolveDir:dir},bundle:true,write:false,outfile:dest,format:'esm',platform:'node',logLevel:'silent'})
await writeFile(dest,outputFiles[0].contents)
const {T,Assembly,boundsOf,cellMatrix,footprint,minClearance,orientedDimensions,fieldColor,fieldScale,matchCellIds,transformedDesign}=await import(pathToFileURL(dest).href)
const beforeDocument=globalThis.document
globalThis.document={createElement(){return {getContext:()=>null}}}
after(async()=>{if(beforeDocument===undefined)delete globalThis.document;else globalThis.document=beforeDocument;await rm(temp,{recursive:true,force:true})})
const seed=JSON.parse(await readFile(join(root,'data/presets/baseline.json'),'utf8'))
const optionB=JSON.parse(await readFile(join(root,'data/presets/option-b.json'),'utf8'))
const defaults={shell:'cutaway',exploded:0,wire:false,connections:false,hidden:new Set(),isolated:null}
const a={id:'C901',positionM:[-.018,.043,0],rotationDeg:[0,0,0],group:0,polarity:1}
const b={id:'C501',positionM:[.018,.043,0],rotationDeg:[0,0,0],group:1,polarity:1}
const fixture={...seed,series:2,parallel:1,cells:[a,b],sensors:[],enclosure:{...seed.enclosure,sizeM:[.1,.1,.07],wallM:.002}}
const close=(left,right,eps=1e-6)=>assert.ok(Math.abs(left-right)<eps,`${left} differs from ${right}`)
const heatFrame=(tempC)=>({tempC})
function colour(mesh,i){const colour=new T.Color();mesh.getColorAt(i,colour);return colour}
function part(model,role){return model.root.children.find(o=>o.userData.role===role)}
function rayAt(cell){return new T.Raycaster(new T.Vector3(cell.positionM[0],.4,cell.positionM[2]),new T.Vector3(0,-1,0))}
function disposeModel(d,opts,action){const m=new Assembly(d,{...defaults,...opts});try{m.root.updateMatrixWorld(true);action(m)}finally{m.dispose()}}

test('ray picking maps ordered instances to stable IDs after reversal and duplication',()=>{
  const extra={...a,id:'C777',positionM:[0,.043,.033]}
  const design={...fixture,cells:[b,extra,a]}
  disposeModel(design,{},m=>{
    for(const c of design.cells)assert.equal(m.pick(rayAt(c),()=>true)?.id,c.id)
    const cut=m.pick(rayAt(extra),p=>p.y<.02);assert.ok(cut&&cut.point.y<.02);assert.equal(cut.id,'holders')
    const sleeve=part(m,'sleeve');assert.deepEqual(sleeve.userData.instances,['C501','C777','C901'])
  })
})
test('quantitative colour uses result ID order, rejects incomplete/mixed IDs, and honours fixed range',()=>{
  disposeModel(fixture,{},m=>{
    const faces=part(m,'result-surface'),ids=['C501','C901']
    m.setField('temperature',heatFrame([42,30]),ids,[20,55])
    assert.equal(faces.visible,true)
    const lo=fieldColor(new T.Color(),a,fixture,'temperature',30,[20,55])
    const hi=fieldColor(new T.Color(),b,fixture,'temperature',42,[20,55])
    close(colour(faces,0).r,lo.r);close(colour(faces,1).r,hi.r)
    faces.geometry.computeBoundingBox();assert.ok(faces.geometry.boundingBox.max.y<.001,'Quantitative cap thickness must fit the physical cell')
    for(const [badIds,vals] of [[['C501'],[28]],[['C501','unrelated'],[22,24]],[['C501','C501'],[33,41]],[ids,[22]]]){
      m.setField('temperature',heatFrame(vals),badIds)
      assert.equal(faces.visible,false)
    }
    assert.deepEqual(fieldScale([NaN,34,42,Infinity]),[34,42]);assert.deepEqual(fieldScale([30,31],[20,55]),[20,55])
    assert.equal(matchCellIds(fixture,ids),true)
  })
})
test('presentation transforms and selection leave canonical design, electrical groups and sensor references intact',()=>{
  const design=structuredClone(fixture),before=JSON.stringify(design)
  for(const shell of ['hidden','clear','cutaway','closed'])disposeModel(design,{shell,exploded:1,wire:true},m=>{
    m.select([a.id]);m.preview(new T.Matrix4().makeTranslation(.007,0,0))
    m.setField('temperature',heatFrame([22,23]),[a.id,b.id]);assert.equal(JSON.stringify(design),before)
  })
  const moved=transformedDesign(design,[b.id],new T.Matrix4().makeTranslation(.003,.001,0))
  assert.equal(moved.cells[0],design.cells[0]);assert.equal(moved.cells[1].group,b.group)
  close(moved.cells[1].positionM[0],.021);close(moved.cells[1].positionM[1],.044)
  assert.deepEqual(moved.cells.map(c=>c.id),design.cells.map(c=>c.id))
  assert.equal(JSON.stringify(design),before)
})
test('metric units, rotation bounds, physical floor origin and case footprint agree with the design',()=>{
  const box=boundsOf(fixture),size=box.getSize(new T.Vector3())
  close(size.x,.1);close(size.y,.1);close(size.z,.07);close(box.min.y,0)
  const tilted={...a,rotationDeg:[90,0,0]}, rotated=orientedDimensions(tilted,fixture.cell.sizeM).getSize(new T.Vector3())
  close(rotated.y,fixture.cell.sizeM[2]);close(rotated.z,fixture.cell.sizeM[1])
  const world=new T.Vector3().setFromMatrixPosition(cellMatrix(a,0,.1))
  assert.deepEqual(world.toArray(),a.positionM)
  close(minClearance(fixture,[a.id]),a.positionM[1]-fixture.cell.sizeM[1]/2-.002)
  const poly=[[-.02,-.02],[.02,-.02],[.02,0],[0,0],[0,.02],[-.02,.02]]
  assert.deepEqual(footprint({...fixture,enclosure:{...fixture.enclosure,shape:'polygon',polygon:poly}}),poly)
})
test('hidden and isolated geometry stays out of picking; the three cell forms retain mapped bodies and contacts',()=>{
  for(const shape of ['cylindrical','prismatic','pouch']){
    const design={...fixture,cell:{...fixture.cell,shape}}
    disposeModel(design,{hidden:new Set([a.id]),isolated:new Set([b.id])},m=>{
      assert.deepEqual(m.centres().map(q=>q.id),[b.id])
      assert.equal(part(m,'sleeve').count,1)
      assert.ok(part(m,'terminal'))
      assert.equal(m.pick(rayAt(a),()=>true),null);assert.equal(m.pick(rayAt(b),()=>true)?.id,b.id)
    })
  }
})
test('primary 117- and 195-cell modules use instanced sleeves and valid IDs',()=>{
  for(const [design,count] of [[seed,117],[optionB,195]])disposeModel(design,{},m=>{
    const sleeve=part(m,'sleeve');assert.equal(sleeve.count,count)
    assert.equal(new Set(sleeve.userData.instances).size,count)
    m.setField('topology',null,[]);assert.equal(part(m,'result-surface').visible,true)
    const bounds=m.selectionBounds([design.cells.at(-1).id]);assert.equal(bounds.isEmpty(),false)
    assert.equal(m.pick(rayAt(design.cells[0]),()=>true)?.id,design.cells[0].id)
  })
})

if(process.env.VOLTTWIN_GEOMETRY_BENCH==='1')test('CPU geometry microbenchmark',async t=>{
  const synthetic={...optionB,parallel:optionB.parallel*2,cells:[...optionB.cells,...optionB.cells.map((c,i)=>({...c,id:'BX'+i,positionM:[c.positionM[0],c.positionM[1]+optionB.cell.sizeM[1]+.004,c.positionM[2]]}))]}
  const stats=values=>{const sorted=[...values].sort((a,b)=>a-b);return ['median','p95'].map((m,i)=>m+'='+sorted[Math.floor((i===1 ? .95 : .5)*(sorted.length-1))].toFixed(3)+'ms').join(' ')}
  for(const d of [seed,optionB,synthetic]){
    const buildMs=[],lookupMs=[],colourMs=[],ids=d.cells.map(c=>c.id),frame=heatFrame(ids.map((_,i)=>22+i*.02))
    for(let n=0;n<23;n++){
      const start=performance.now(),model=new Assembly(d,defaults)
      const built=performance.now()
      model.root.updateMatrixWorld(true)
      const renderStart=performance.now();model.setField('temperature',frame,ids);const renderEnd=performance.now()
      const ray=rayAt(d.cells[Math.floor(d.cells.length*.58)]);const pickStart=performance.now();model.pick(ray,()=>true);const end=performance.now()
      if(n>=3){buildMs.push(built-start);lookupMs.push(end-pickStart);colourMs.push(renderEnd-renderStart)}
      model.dispose()
    }
    t.diagnostic(d.cells.length+' cells · assembly '+stats(buildMs)+' · colour buffers '+stats(colourMs)+' · ray pick '+stats(lookupMs))
  }
})
