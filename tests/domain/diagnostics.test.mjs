import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),temp=await mkdtemp(path.join(tmpdir(),'volttwin-diagnostics-')),outfile=path.join(temp,'diagnostics.mjs')
const {outputFiles}=await build({stdin:{contents:"export * from './apps/web/src/results/diagnostics';export {seriesFor,sampleIndices} from './apps/web/src/results/SignalChart';export {default as Dashboard,StudyStats} from './apps/web/src/results/Dashboard';export {createElement} from 'react';export {renderToStaticMarkup} from 'react-dom/server'",resolveDir:root},bundle:true,write:false,outfile,format:'esm',platform:'node',banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},loader:{'.css':'empty'},logLevel:'silent'})
await writeFile(outfile,outputFiles[0].contents)
const {cellReadings,temperatureBins,controlSegments,activeCeiling,temperatureColor,seriesFor,sampleIndices,Dashboard,StudyStats,createElement,renderToStaticMarkup}=await import(pathToFileURL(outfile).href)
after(()=>rm(temp,{recursive:true,force:true}))
const design=JSON.parse(await readFile(path.join(root,'data/presets/baseline.json'),'utf8'))
const run={job:{engine:'network'},design:{...design,series:2,parallel:2,cells:[{id:'A',group:0},{id:'B',group:0},{id:'C',group:1},{id:'D',group:1}]},result:{cellIds:['D','B','C','A'],frames:[]}}
const frame={t:0,tempC:[37,35,36,34],voltageV:50,currentA:10,requestedA:10,step:0,maxC:37,minC:34,meanC:35.5,soc:.8,probesC:{}}

test('electrical heatmap follows stable recorded IDs across reordered geometry and output arrays',()=>{
  const readings=cellReadings(run,frame)
  assert.deepEqual(readings.map(c=>[c.id,c.group,c.temperature]),[['A',0,34],['B',0,35],['C',1,36],['D',1,37]])
  const reordered={...run,design:{...run.design,cells:[...run.design.cells].reverse()},result:{...run.result,cellIds:['A','C','B','D']}}
  assert.deepEqual(cellReadings(reordered,{...frame,tempC:[34,36,35,37]}).map(({index,...c})=>c),readings.map(({index,...c})=>c))
  assert.deepEqual(cellReadings({...run,result:{...run.result,cellIds:['A','A','C','D']}},frame),[])
  assert.deepEqual(cellReadings(run,{...frame,tempC:[35]}),[])
  assert.equal(cellReadings(run,{...frame,tempC:[37,35,NaN,34]}).length,3)
  assert.deepEqual(cellReadings({...run,job:{engine:'pybamm'},result:{cellIds:['LG-M50-Chen2020']}},{...frame,tempC:[29]}).map(c=>[c.id,c.temperature]),[['LG-M50-Chen2020',29]])
})
test('temperature histogram counts every valid cell exactly once including extrema and identical temperatures',()=>{
  for(const values of [[-5,0,10,45,45],[35,35,35],[0]]){
    const readings=values.map((temperature,i)=>({id:String(i),group:0,index:i,temperature}))
    const bins=temperatureBins(readings)
    assert.equal(bins.reduce((sum,b)=>sum+b.cells.length,0),values.length)
    assert.equal(new Set(bins.flatMap(b=>b.cells.map(c=>c.id))).size,values.length)
    assert.ok(bins.every(b=>Number.isFinite(b.low)&&b.high>b.low))
  }
  assert.deepEqual(temperatureBins([]),[])
})
test('controller segments use elapsed time with duplicate transition timestamps, not sample counts',()=>{
  const frames=[{t:0,bms:'normal'},{t:1,bms:'normal'},{t:1,bms:'derating'},{t:31,bms:'derating'},{t:32,bms:'cutoff'},{t:40,bms:'cutoff'}]
  const segments=controlSegments(frames)
  assert.deepEqual(segments,[{state:'normal',from:0,to:1,index:0},{state:'derating',from:1,to:32,index:2},{state:'cutoff',from:32,to:40,index:4}])
  assert.equal(segments.reduce((sum,s)=>sum+s.to-s.from,0),40)
  assert.deepEqual(controlSegments([{t:0,bms:'normal'}]),[])
})
test('headroom respects active cell limits, project limits and the separate PyBaMM reference',()=>{
  assert.equal(activeCeiling(run,{...frame,currentA:-5}),45)
  const discharge={...run,design:{...run.design,scenario:{...run.design.scenario,steps:[{kind:'discharge'}]}}}
  assert.equal(activeCeiling(discharge,frame),55)
  assert.equal(activeCeiling({...discharge,design:{...discharge.design,limits:{...discharge.design.limits,peakC:40}}},frame),40)
  assert.equal(activeCeiling({...run,job:{engine:'pybamm'}},frame),null)
})
test('power uses signed recorded terminal voltage/current and decimation retains sharp extrema',()=>{
  const power=seriesFor('Power',run).series[0]
  assert.equal(power.value(frame),.5);assert.equal(power.value({...frame,currentA:-10}),-.5)
  assert.equal(seriesFor('Spread',run).series[0].value(frame),3)
  const values=Array(5000).fill(0);values[123]=88;values[124]=-34
  const indices=sampleIndices(values,100)
  for(const i of [0,123,124,4999])assert.ok(indices.includes(i))
  assert.notEqual(temperatureColor(10,10,40),temperatureColor(40,10,40))
  assert.equal(temperatureColor(NaN,10,40),'#dfe7e9')
})
test('zero-energy, uniform-temperature and reference dashboards render finite SVGs without inventing module limits',()=>{
  const f={...frame,tempC:[35,35,35,35],minC:35,maxC:35,meanC:35,currentA:0,requestedA:0,heatW:0,acceptedWh:0,deliveredWh:0,auxWh:0,cellSoc:[.8,.8,.8,.8],cellV:[3.6,3.6,3.6,3.6],cellA:[0,0,0,0],bms:'normal'}
  const summary={peakC:35,acceptedWh:0,deliveredWh:0,lossWh:0,auxWh:0}
  const record={...run,result:{...run.result,summary,frames:[f,{...f,t:10}]}}
  const html=renderToStaticMarkup(createElement(Dashboard,{run:record,index:0,onIndex:()=>{},selected:[],onSelect:()=>{},canSelect:true,checks:[]}))
  assert.ok(!/NaN|Infinity/.test(html))
  assert.match(html,/34\.75/);assert.match(html,/35\.25/)
  assert.match(html,/Electrical|electrical/)
  const reference={...record,job:{engine:'pybamm'},result:{...record.result,cellIds:['LG-M50-Chen2020'],frames:[{...f,tempC:[35],bms:'reference'}]}}
  const stats=renderToStaticMarkup(createElement(StudyStats,{run:reference,frame:reference.result.frames[0]}))
  assert.match(stats,/Reference limits separate/)
  assert.ok(!/NaN|Infinity/.test(stats))
})
