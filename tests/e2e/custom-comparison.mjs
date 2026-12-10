import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

export async function customComparison({page,url,nav,done}){
  const request=async(route,body)=>{
    const response=await fetch(url+'/api/'+route,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined})
    assert.ok(response.ok,await response.clone().text());return response.json()
  }
  const base=(await request('projects/baseline')).design
  const first=structuredClone(base),second=structuredClone(base)
  const stamp=Date.now()
  first.name='Custom passive '+stamp;second.name='Custom air '+stamp
  first.scenario={...first.scenario,initialSoc:.8,ambientC:35,initialC:35,steps:[{kind:'discharge',durationS:60,rateC:.2}],sampleS:5}
  first.limits={...first.limits,maxChargeMin:null}
  second.scenario={...first.scenario,ambientC:25,initialC:25}
  second.cooling={...second.cooling,mode:'air',hWm2K:35,fanW:3}
  second.limits=structuredClone(first.limits)
  const a=await request('projects',{design:first}),b=await request('projects',{design:second})
  await page.reload();await page.getByText('Solver online',{exact:true}).waitFor()
  await nav('Workbench');await page.locator(`[data-project-id="${a.id}"]`).click()
  await nav('Compare')
  const compare=page.getByRole('region',{name:'Design comparison'})
  await compare.getByRole('button',{name:'Clear selection',exact:true}).click()
  assert.equal(await compare.getByRole('button',{name:'Run comparison',exact:true}).isDisabled(),true)
  await compare.getByRole('checkbox',{name:'Compare '+first.name,exact:true}).check()
  await compare.getByRole('checkbox',{name:'Compare '+second.name,exact:true}).check()
  await compare.getByRole('button',{name:'Run comparison',exact:true}).click()
  await page.getByText('Comparison results ready',{exact:true}).waitFor({timeout:90000})
  const table=compare.getByRole('table').first()
  assert.equal(await table.getByRole('columnheader').count(),3)
  assert.ok(!(await table.innerText()).includes('Option A'))
  await compare.getByRole('img',{name:'Comparison temperature overlay'}).waitFor()
  await compare.getByRole('combobox',{name:'Comparison signal'}).selectOption('Power')
  await compare.getByRole('img',{name:'Comparison power overlay'}).waitFor()
  assert.ok((await compare.locator('.vc-deltas').innerText()).includes(first.name))
  assert.deepEqual(await request('projects/'+a.id),a)
  assert.deepEqual(await request('projects/'+b.id),b)
  if(process.env.VOLTTWIN_CREDIBILITY_SCREENSHOTS==='1')await compare.screenshot({path:'/tmp/volttwin-custom-comparison.png',timeout:10000})
  await page.reload();await page.getByText('Solver online',{exact:true}).waitFor();await nav('Compare')
  assert.equal(await compare.getByRole('checkbox',{name:'Compare '+first.name,exact:true}).isChecked(),true)
  await compare.getByRole('img',{name:'Comparison temperature overlay'}).waitFor()
  const download=page.waitForEvent('download');await compare.getByRole('button',{name:'Export report',exact:true}).click()
  const file=await download,html=await readFile(await file.path(),'utf8')
  assert.match(html,/Numerical validation of recorded data/);assert.ok(html.includes(a.designHash));assert.ok(html.includes(b.designHash))
  await compare.getByRole('button',{name:/Inspect rev\./}).first().click()
  const analysis=page.getByRole('region',{name:'Simulation analysis'})
  await analysis.getByRole('tab',{name:'Validation',exact:true}).click()
  const validation=analysis.getByRole('region',{name:'Model validation'})
  await validation.getByRole('button',{name:'Run numerical benchmarks',exact:true}).click()
  await validation.getByText('All four numerical benchmarks passed.',{exact:true}).waitFor({timeout:20000})
  await validation.getByText('Pending',{exact:true}).waitFor()
  const evidenceDownload=page.waitForEvent('download');await validation.getByRole('button',{name:'Download validation evidence',exact:true}).click()
  const evidence=JSON.parse(await readFile(await (await evidenceDownload).path(),'utf8'))
  assert.equal(evidence.numericalBenchmarks.passed,true)
  assert.ok(evidence.recordedAudits.every(c=>c.status==='pass'||c.status==='na'))
  assert.match(evidence.physicalCalibration,/Pending/)
  if(process.env.VOLTTWIN_CREDIBILITY_SCREENSHOTS==='1')await validation.screenshot({path:'/tmp/volttwin-validation-panel.png',timeout:10000})
  done('Custom-only comparison, common-condition snapshots, preserved originals, reload lineage, report and computed validation evidence')
}
