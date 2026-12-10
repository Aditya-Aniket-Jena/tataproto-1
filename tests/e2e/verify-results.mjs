// Independent acceptance checks through the production ASGI app and real solver subprocesses.
// Usage: node tests/e2e/verify-results.mjs [path/to/gzipped/full-records.json.gz]
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync,promises as fs} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {build} from 'esbuild'
import {pathToFileURL} from 'node:url'

const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../..')
const temp=await fs.mkdtemp(path.join(tmpdir(),'volttwin-verify-'))
const file=process.argv[2] || path.join(temp,'records.json.gz')
try{
  if(!process.argv[2]){
    const local=path.join(root,'.venv','bin','python')
    const python=process.env.VOLTTWIN_PYTHON || (existsSync(local)?local:'python3')
    const proc=spawnSync(python,[path.join(here,'collect_evidence.py'),file],{cwd:root,stdio:'inherit',timeout:210000})
    assert.equal(proc.status,0,proc.error?.message || 'Production worker failed')
  }
  const records=JSON.parse(gunzipSync(await fs.readFile(file)).toString())
  const output=path.join(temp,'verification.mjs')
  const {outputFiles}=await build({stdin:{contents:"export * from './apps/web/src/results/analysis';export * as report from './apps/web/src/results/report'",resolveDir:root},bundle:true,write:false,outfile:output,format:'esm',platform:'node',logLevel:'silent'})
  await fs.writeFile(output,outputFiles[0].contents)
  const analysis=await import(pathToFileURL(output).href),{report}=analysis
  const {primaryIds,compareCandidates,recommendation,defaultWeights,runChecks,proposalReference}=analysis
  const hashes=Object.fromEntries(records.map(r=>[r.job.projectId,r.job.designHash]))
  const baseline=records.find(r=>r.job.projectId==='baseline')
  const rows=compareCandidates(primaryIds,records,hashes,baseline.design)
  assert.deepEqual(rows.map(r=>r.status),['infeasible','eligible','infeasible'],JSON.stringify(rows.map(({label,detail})=>({label,detail}))))
  assert.match(rows[0].detail,/Time to charge termination/i)
  assert.match(rows[2].detail,/mass/i)
  for(const w of [defaultWeights,{mass:100,cost:0,temperature:0},{mass:0,cost:100,temperature:0}]) assert.equal(recommendation(rows,w).title,'Option A')
  const fresh={...hashes,baseline:'test-only-earlier-hash'}
  assert.equal(compareCandidates(primaryIds,records,fresh,baseline.design)[0].status,'stale')
  assert.equal(recommendation(compareCandidates(primaryIds,records.slice(0,2),hashes,baseline.design),defaultWeights).title,'Comparison incomplete')
  // Deliberately corrupt fixture metadata and verify it cannot enter a live recommendation.
  const mismatch=records.map(r=>r.job.projectId==='option-a'?{...r,job:{...r.job,scenarioHash:'test-only-mismatch'}}:r)
  assert.equal(compareCandidates(primaryIds,mismatch,hashes,baseline.design)[1].status,'different')
  const reference=records.map(r=>r.job.projectId==='option-a'?{...r,job:{...r.job,engine:'pybamm'}}:r)
  assert.equal(compareCandidates(primaryIds,reference,hashes,baseline.design)[1].status,'missing')
  const copied=records.map(r=>({...r,comparisonSlot:r.job.projectId,job:{...r.job,projectId:'test-copy-'+r.job.projectId}}))
  const copyHashes=Object.fromEntries(copied.map(r=>[r.job.projectId,r.job.designHash]))
  assert.equal(recommendation(compareCandidates(primaryIds,copied,copyHashes,baseline.design),defaultWeights).title,'Option A')
  const parentDesigns={baseline:{...baseline.design, cooling:{...baseline.design.cooling,hWm2K:99}}}
  assert.equal(compareCandidates(primaryIds,copied,copyHashes,baseline.design,parentDesigns)[0].status,'stale')
  const wrongApplication={...baseline.design,profile:'solar'}
  assert.equal(recommendation(compareCandidates(primaryIds,records,hashes,wrongApplication),defaultWeights).title,'Comparison incomplete')
  // Numerical checks independently reproduce KCL, I²R, gross terminal energy and peak temperatures.
  const close=(v,w,tolerance,label)=>assert.ok(Math.abs(v-w)<=tolerance,`${label}: ${v} versus ${w}, tolerance ${tolerance}`)
  const actual=[]
  for(const r of records){
    const {design:d,result,preflight:{metrics}}=r
    const series=d.series,parallel=d.parallel,n=series*parallel
    const indices=new Map(result.cellIds.map((id,i)=>[id,i]))
    assert.equal(new Set(result.cellIds).size,n)
    assert.equal(result.cellIds.length,n)
    close(metrics.nominalV,d.cell.nominalV*series,1e-10,'nominal V')
    close(metrics.capacityAh,d.cell.capacityAh*parallel,1e-10,'nominal Ah')
    close(metrics.usableWh,.90*metrics.nominalV*metrics.capacityAh,1e-8,'window Wh')
    close(metrics.massKg,metrics.bom.reduce((sum,it)=>sum+it.massKg,0),1e-9,'mass')
    let accepted=0,peak=-Infinity,prev=null
    for(const f of result.frames){
      assert.equal(f.tempC.length,n)
      assert.equal(f.cellA.length,n)
      const group0=d.cells.filter(c=>c.group===0)
      close(group0.reduce((sum,c)=>sum+f.cellA[indices.get(c.id)],0),f.currentA,parallel*0.51e-6,'pack KCL')
      close(f.cellA.reduce((sum,i)=>sum+i*i*d.cell.resistanceOhm,0),f.heatW,n*2*d.cell.maxDischargeA*d.cell.resistanceOhm*.51e-6,'heat')
      close(Math.max(...f.tempC),f.maxC,.51e-6,'frame maximum')
      peak=Math.max(peak,f.maxC)
      for(const probe of d.sensors) close(f.probesC[probe.id],f.tempC[indices.get(probe.cellId)],.51e-6,'probe mapping')
      if(prev){assert.ok(f.t>=prev.t);accepted+=(f.t-prev.t)*(Math.max(0,-f.currentA*f.voltageV)+Math.max(0,-prev.currentA*prev.voltageV))/7200}
      prev=f
    }
    close(peak,result.summary.peakC,1e-6,'solver retained peak frame')
    // This independent quadrature runs on the coarser exported frames; the solver integrates internal steps.
    close(accepted,result.summary.acceptedWh,Math.max(1,result.summary.acceptedWh*.015),'accepted energy (Wh)')
    assert.ok(!runChecks(r).some(c=>c.status==='unknown'))
    assert.ok(!runChecks(r).some(c=>c.id==='mode-temperature'&&c.status==='fail'))
    actual.push({id:r.job.projectId,cells:n,frames:result.frames.length,peakC:result.summary.peakC,chargeMin:result.summary.chargeMin,acceptedWh:result.summary.acceptedWh,independentWh:accepted,massKg:metrics.massKg})
  }
  const referenceCalculation=proposalReference()
  close(referenceCalculation.heat,70.22925,1e-8,'poster heat')
  // Capture the generated stand-alone report as a Blob through the real export path.
  let captured
  URL.createObjectURL=blob=>{captured=blob;return 'blob:engineering-evidence-test'}
  globalThis.document={createElement:()=>({click(){}})}
  report.downloadReport('Evidence audit',records,rows,defaultWeights,true)
  const html=await captured.text()
  assert.match(html,/Option A/);assert.match(html,/Guardrails and evidence/)
  for(const r of records){assert.ok(html.includes(r.job.designHash));assert.ok(html.includes(r.job.scenarioHash));assert.ok(html.includes(r.job.id))}
  assert.equal((html.match(/<svg aria-label="Stored module footprint/g)||[]).length,3)
  console.log(JSON.stringify({recommendation:'Option A',actual,reportBytes:captured.size,checks:'current and common conditions, hard limits, clone matching, KCL, I²R, probe mapping, terminal-energy quadrature, report lineage'},null,2))
}finally{await fs.rm(temp,{recursive:true,force:true})}
