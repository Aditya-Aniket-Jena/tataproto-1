import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {spawnSync} from 'node:child_process'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),temp=await mkdtemp(path.join(tmpdir(),'volttwin-credibility-')),outfile=path.join(temp,'evidence.mjs')
const {outputFiles}=await build({stdin:{contents:"export * from './apps/web/src/results/analysis';export * from './apps/web/src/results/validation'",resolveDir:root},bundle:true,write:false,outfile,format:'esm',platform:'node',logLevel:'silent'})
await writeFile(outfile,outputFiles[0].contents)
const {recordedAudits,parameterEvidence,compareCandidates,slotOf,recommendation,defaultWeights}=await import(pathToFileURL(outfile).href)
after(()=>rm(temp,{recursive:true,force:true}))
const proc=spawnSync(path.join(root,'.venv/bin/python'),['-c',`import json
from packages.domain import presets,preflight
from services.simulation import run_network
d=presets()['baseline']
d['scenario'].update(steps=[dict(kind='discharge',durationS=60,rateC=.2)],sampleS=5,initialSoc=.8)
d['limits']['maxChargeMin']=None
print(json.dumps(dict(design=d,preflight=preflight(d),result=run_network(d),job=dict(id='fixture-run',projectId='fixture',designHash='fixture-hash',scenarioHash='common',revision=1,engine='network'))))`],{cwd:root,encoding:'utf8'})
assert.equal(proc.status,0,proc.stderr)
const record=JSON.parse(proc.stdout)
test('audits pass on actual solver frames and detect corrupt branch, heat, probe and identity data',()=>{
  const audits=recordedAudits(record)
  assert.ok(audits.length>=6)
  assert.ok(audits.every(c=>c.status==='pass'),JSON.stringify(audits))
  for(const [key,mutate] of [
    ['current',r=>r.result.frames[1].cellA[0]+=1],
    ['heat',r=>r.result.frames[1].heatW+=1],
    ['probes',r=>r.result.frames[1].probesC[r.design.sensors[0].id]+=1],
    ['arrays',r=>r.result.cellIds[1]=r.result.cellIds[0]],
    ['peak',r=>r.result.summary.peakC+=1],
  ]){const changed=structuredClone(record);mutate(changed);assert.equal(recordedAudits(changed).find(c=>c.id===key).status,'fail')}
  const varied=structuredClone(record);varied.design.scenario.variationPct=4
  assert.equal(recordedAudits(varied).find(c=>c.id==='heat').status,'unknown')
})
test('source categories match individual catalogue values and never claim experimental validation',()=>{
  const parameters=parameterEvidence(record)
  assert.equal(parameters.find(p=>p.label==='Cell capacity').classification,'Datasheet transcription')
  assert.equal(parameters.find(p=>p.label==='Effective DC resistance').classification,'Model assumption')
  const imported=structuredClone(record);imported.design.cell.capacityAh=7
  assert.equal(parameterEvidence(imported).find(p=>p.label==='Cell capacity').classification,'User-defined')
  imported.design.cell.id='custom-samsung-50e'
  assert.ok(parameterEvidence(imported).every(p=>p.classification!=='Datasheet transcription'))
  const ref={...record,job:{...record.job,engine:'pybamm'}}
  assert.equal(parameterEvidence(ref).length,1)
  assert.match(parameterEvidence(ref)[0].value,/LG M50/)
})
test('custom comparisons survive loss of local slot mappings and reject changed parents or scenarios',()=>{
  const sources={a:structuredClone(record.design),b:structuredClone(record.design)}
  sources.a.name='Custom passive';sources.b.name='Custom air'
  const runs=Object.entries(sources).map(([id,design])=>({...structuredClone(record),design:{...design,comparisonSource:{projectId:id,revision:1,designHash:'origin-'+id}},job:{...record.job,projectId:'study-'+id,designHash:'study-hash-'+id}}))
  const hashes={a:'origin-a',b:'origin-b','study-a':'study-hash-a','study-b':'study-hash-b'}
  assert.equal(slotOf(runs[0]),'a')
  const rows=compareCandidates(['a','b'],runs,hashes,record.design,sources)
  assert.deepEqual(rows.map(r=>r.label),['Custom passive','Custom air'])
  assert.ok(rows.every(r=>r.status==='eligible'),JSON.stringify(rows))
  const changed=compareCandidates(['a','b'],runs,{...hashes,a:'edited'},record.design,sources)
  assert.equal(changed[0].status,'stale');assert.equal(recommendation(changed,defaultWeights).title,'Comparison incomplete')
  const altered=structuredClone(runs);altered[1].design.scenario.ambientC+=5
  assert.equal(compareCandidates(['a','b'],altered,hashes,record.design,sources)[1].status,'different')
  const reference=structuredClone(runs);reference[1].job.engine='pybamm'
  assert.equal(compareCandidates(['a','b'],reference,hashes,record.design,sources)[1].status,'missing')
})
